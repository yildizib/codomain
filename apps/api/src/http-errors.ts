import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type INestApplication,
} from "@nestjs/common";
import {
  restErrorCodeSchema,
  restErrorSchema,
  type RestErrorCode,
} from "@codomain/contracts/rest";
import { z } from "zod";

export const requestIdHeader = "X-Request-Id";
const catalogSchema = z.record(restErrorCodeSchema, z.string().min(1));
const messages = {
  en: loadCatalog("en"),
  tr: loadCatalog("tr"),
};

function loadCatalog(language: "en" | "tr") {
  const path = new URL(
    `../../../locales/${language}/errors.json`,
    import.meta.url,
  );
  const catalog: unknown = JSON.parse(readFileSync(path, "utf8"));
  return catalogSchema.parse(catalog);
}

const errorCodes = new Map<number, RestErrorCode>([
  [400, "INVALID_INPUT"],
  [401, "AUTH_REQUIRED"],
  [403, "FORBIDDEN"],
  [404, "NOT_FOUND"],
  [409, "CONFLICT"],
  [429, "RATE_LIMITED"],
  [503, "UNAVAILABLE"],
]);

export class PublicHttpException extends HttpException {
  constructor(
    readonly publicCode: RestErrorCode,
    status: number,
  ) {
    super(publicCode, status);
  }
}

export function requestLanguage(header: string | undefined): "en" | "tr" {
  const preferences = (header ?? "").split(",").map((entry) => {
    const [tag = "", weight = "q=1"] = entry.trim().toLowerCase().split(";");
    const quality = /^q=(0(?:\.\d+)?|1(?:\.0+)?)$/.exec(weight.trim());
    return {
      language: tag.trim().split("-")[0],
      weight: Number(quality?.[1] ?? 0),
    };
  });
  preferences.sort((a, b) => b.weight - a.weight);
  return preferences.find(
    ({ language, weight }) =>
      weight > 0 && weight <= 1 && (language === "en" || language === "tr"),
  )?.language === "tr"
    ? "tr"
    : "en";
}

@Catch()
class PublicHttpErrors {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<IncomingMessage>();
    const response = http.getResponse<ServerResponse>();
    if (response.headersSent) {
      response.end();
      return;
    }
    const receivedStatus =
      error instanceof HttpException ? error.getStatus() : 500;
    const code =
      error instanceof PublicHttpException
        ? error.publicCode
        : errorCodes.get(receivedStatus);
    const language = requestLanguage(request.headers["accept-language"]);
    const requestId = response.getHeader(requestIdHeader);
    const body = restErrorSchema.parse({
      code: code ?? "INTERNAL_ERROR",
      message: messages[language][code ?? "INTERNAL_ERROR"],
      requestId: typeof requestId === "string" ? requestId : randomUUID(),
    });
    response.statusCode = code ? receivedStatus : 500;
    response.setHeader(requestIdHeader, body.requestId);
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Content-Language", language);
    response.setHeader("Cache-Control", "no-store");
    if (!code) {
      console.error("HTTP request failed.", { requestId: body.requestId });
    }
    response.end(JSON.stringify(body));
  }
}

export function configureHttpErrors(app: INestApplication): void {
  app.use(
    (_request: IncomingMessage, response: ServerResponse, next: () => void) => {
      response.setHeader(requestIdHeader, randomUUID());
      next();
    },
  );
  app.useGlobalFilters(new PublicHttpErrors());
}
