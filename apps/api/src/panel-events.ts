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
  restPrefix,
} from "@codomain/contracts/rest";
import {
  catchError,
  defer,
  EMPTY,
  finalize,
  fromEvent,
  map,
  takeUntil,
  type Observable,
} from "rxjs";
import { requestIdHeader } from "./http-errors.js";
import { isFromPanelOrigin, readPanelSessionToken } from "./panel-request.js";

export const panelEventsDependencies = Symbol("Panel events dependencies");

export interface PanelEventsSession {
  recipient: string;
  revoked: AbortSignal;
  close?: () => void;
}

export interface PanelEventsDependencies {
  panelOrigin: string;
  authenticate(sessionToken: string): Promise<PanelEventsSession | undefined>;
  eventsFor(recipient: string, after: string | undefined): Observable<unknown>;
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
    const token = readPanelSessionToken(request.headers.cookie);
    if (!dependencies || !token) throw new UnauthorizedException();

    if (!isFromPanelOrigin(request, dependencies.panelOrigin)) {
      throw new ForbiddenException();
    }
    const cursor = eventCursorSchema
      .optional()
      .safeParse(request.headers["last-event-id"]);
    if (!cursor.success) throw new BadRequestException();
    const session = await dependencies.authenticate(token);
    if (!session || session.revoked.aborted) {
      session?.close?.();
      throw new UnauthorizedException();
    }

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
      finalize(() => session.close?.()),
    );
  }
}
