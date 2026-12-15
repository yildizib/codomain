import { z } from "zod";
import {
  acceptedSchema,
  accountRoutes,
  addressSchema,
  consumeLinkSchema,
  loginSchema,
  panelAccountSessionSchema,
  policyVersionsSchema,
  registrationSchema,
  resetSchema,
} from "./account.ts";

export const restPrefix = "api/v1";
export const serviceStatusRoute = "status";
export const openApiRoute = "openapi.json";
export const panelEventsRoute = "events";
export const panelSessionCookie = "__Host-codomain-session";

export const restErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "AUTH_REQUIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "UNAVAILABLE",
  "INTERNAL_ERROR",
  "INVALID_EMAIL",
  "INVALID_PASSWORD",
  "POLICIES_REQUIRED",
  "INVALID_LINK",
]);
export type RestErrorCode = z.infer<typeof restErrorCodeSchema>;

export const restErrorSchema = z.strictObject({
  code: restErrorCodeSchema,
  message: z.string(),
  requestId: z.uuid(),
});

export const eventCursorSchema = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const panelEventSchema = z.strictObject({
  id: eventCursorSchema,
  kind: z.enum(["notifications.changed", "jobs.changed", "refresh"]),
});

export const serviceStatusSchema = z.strictObject({
  status: z.literal("ok"),
});

function errorResponse(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/RestError" },
      },
    },
  };
}

function accountOperation(
  operationId: string,
  summary: string,
  result: z.ZodType,
  body?: z.ZodType,
) {
  return {
    operationId,
    summary,
    ...(body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: z.toJSONSchema(body) } },
          },
        }
      : {}),
    responses: {
      "200": {
        description: "Account interface response",
        content: {
          "application/json": { schema: z.toJSONSchema(result) },
        },
      },
      default: errorResponse("The account operation could not be completed"),
    },
  };
}

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Codomain REST API",
    version: "1.0.0",
  },
  paths: {
    [`/${restPrefix}/${accountRoutes.policies}`]: {
      get: accountOperation(
        "getAccountPolicies",
        "Read current legal versions",
        policyVersionsSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.register}`]: {
      post: accountOperation(
        "registerPasswordAccount",
        "Register a password account",
        acceptedSchema,
        registrationSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.resend}`]: {
      post: accountOperation(
        "resendVerification",
        "Request an email verification link",
        acceptedSchema,
        addressSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.verify}`]: {
      post: accountOperation(
        "verifyAccountEmail",
        "Consume an email verification link",
        acceptedSchema,
        consumeLinkSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.resetRequest}`]: {
      post: accountOperation(
        "requestPasswordReset",
        "Request a password reset link",
        acceptedSchema,
        addressSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.reset}`]: {
      post: accountOperation(
        "consumePasswordReset",
        "Consume a password reset link",
        acceptedSchema,
        resetSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.login}`]: {
      post: accountOperation(
        "loginPasswordAccount",
        "Sign in to the panel",
        panelAccountSessionSchema,
        loginSchema,
      ),
    },
    [`/${restPrefix}/${accountRoutes.logout}`]: {
      post: {
        ...accountOperation(
          "logoutPasswordAccount",
          "Sign out of this panel session",
          acceptedSchema,
        ),
        parameters: [
          {
            name: "X-CSRF-Token",
            in: "header",
            required: true,
            schema: { type: "string" },
          },
        ],
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${accountRoutes.session}`]: {
      get: {
        ...accountOperation(
          "getPanelSession",
          "Read the current panel session",
          panelAccountSessionSchema,
        ),
        security: [{ panelSession: [] }],
      },
    },
    [`/${restPrefix}/${serviceStatusRoute}`]: {
      get: {
        operationId: "getServiceStatus",
        summary: "Get the API process status",
        responses: {
          "200": {
            description: "The API process is serving requests",
            content: {
              "application/json": {
                schema: z.toJSONSchema(serviceStatusSchema, {
                  target: "draft-2020-12",
                }),
              },
            },
          },
          "500": errorResponse("An unexpected error occurred"),
        },
      },
    },
    [`/${restPrefix}/${panelEventsRoute}`]: {
      get: {
        operationId: "getPanelEvents",
        summary: "Subscribe to scoped panel change events",
        security: [{ panelSession: [] }],
        parameters: [
          {
            name: "Last-Event-ID",
            in: "header",
            required: false,
            schema: z.toJSONSchema(eventCursorSchema),
          },
        ],
        responses: {
          "200": {
            description: "Event stream for the current session's account",
            content: { "text/event-stream": { schema: { type: "string" } } },
          },
          "400": errorResponse("Invalid event cursor"),
          "401": errorResponse("A current session is required"),
          "403": errorResponse("The request is outside the panel origin"),
          "500": errorResponse("An unexpected error occurred"),
        },
      },
    },
  },
  components: {
    schemas: {
      RestError: z.toJSONSchema(restErrorSchema),
    },
    securitySchemes: {
      panelSession: { type: "apiKey", in: "cookie", name: panelSessionCookie },
    },
  },
};
