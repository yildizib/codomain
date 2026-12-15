import type { IncomingMessage, ServerResponse } from "node:http";
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Inject,
  Req,
  Res,
  Sse,
  UnauthorizedException,
  type MessageEvent,
} from "@nestjs/common";
import {
  eventCursorSchema,
  panelEventSchema,
  panelEventsRoute,
  panelSessionCookie,
  restPrefix,
} from "@codomain/contracts/rest";
import {
  catchError,
  defer,
  EMPTY,
  fromEvent,
  map,
  takeUntil,
  type Observable,
} from "rxjs";
import { requestIdHeader } from "./http-errors.js";

export const panelEventsDependencies = Symbol("Panel events dependencies");

export interface PanelEventsSession {
  recipient: string;
  revoked: AbortSignal;
}

export interface PanelEventsDependencies {
  panelOrigin: string;
  authenticate(sessionToken: string): Promise<PanelEventsSession | undefined>;
  eventsFor(recipient: string, after: string | undefined): Observable<unknown>;
}

function readSessionToken(cookie: string | undefined): string | undefined {
  const prefix = `${panelSessionCookie}=`;
  const matches = (cookie ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches.length !== 1) return;
  const token = matches[0]?.slice(prefix.length);
  if (token && /^[A-Za-z0-9_-]{1,256}$/.test(token)) return token;
}

@Controller(restPrefix)
export class PanelEventsController {
  constructor(
    @Inject(panelEventsDependencies)
    private readonly dependencies: PanelEventsDependencies | null,
  ) {}

  @Sse(panelEventsRoute)
  async events(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Observable<MessageEvent>> {
    const dependencies = this.dependencies;
    const token = readSessionToken(request.headers.cookie);
    if (!dependencies || !token) throw new UnauthorizedException();

    const origin = request.headers.origin;
    const browserContext = request.headers["sec-fetch-site"];
    if (
      origin !== undefined
        ? origin !== dependencies.panelOrigin
        : browserContext !== "same-origin"
    ) {
      throw new ForbiddenException();
    }
    const session = await dependencies.authenticate(token);
    if (!session || session.revoked.aborted) throw new UnauthorizedException();

    const cursor = eventCursorSchema
      .optional()
      .safeParse(request.headers["last-event-id"]);
    if (!cursor.success) throw new BadRequestException();

    return defer(() => {
      if (session.revoked.aborted) return EMPTY;
      return dependencies.eventsFor(session.recipient, cursor.data).pipe(
        map((event) => {
          const { id, kind } = panelEventSchema.parse(event);
          return { id, type: kind, data: { kind } };
        }),
      );
    }).pipe(
      takeUntil(fromEvent(session.revoked, "abort")),
      catchError(() => {
        console.error("Panel event stream failed.", {
          requestId: response.getHeader(requestIdHeader),
        });
        return EMPTY;
      }),
    );
  }
}
