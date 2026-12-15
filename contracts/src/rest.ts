import { z } from "zod";

export const restPrefix = "api/v1";
export const serviceStatusRoute = "status";
export const openApiRoute = "openapi.json";

export const serviceStatusSchema = z.strictObject({
  status: z.literal("ok"),
});

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "Codomain REST API",
    version: "1.0.0",
  },
  paths: {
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
        },
      },
    },
  },
};
