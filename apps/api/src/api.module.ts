import "reflect-metadata";
import { Controller, Get, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  openApiDocument,
  openApiRoute,
  restPrefix,
  serviceStatusRoute,
  serviceStatusSchema,
} from "@codomain/contracts/rest";
import { configureHttpErrors } from "./http-errors.js";
import { applyHttpMaintenance } from "./maintenance-http.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  AccountController,
  accountRuntimeToken,
} from "./account.controller.js";
import { createAccountRuntime } from "./account-runtime.js";
import { AdminController } from "./admin.controller.js";
import { CustomerAccessController } from "./customer-access.controller.js";
import { SitesController } from "./sites.controller.js";
import { McpCredentialsController } from "./mcp-credentials.controller.js";
import { DraftDeliveryController } from "./draft-delivery.controller.js";
import { OwnerPrivacyController } from "./owner-privacy.controller.js";
import {
  PanelEventsController,
  panelEventsDependencies,
  type PanelEventsDependencies,
} from "./panel-events.js";

@Controller(restPrefix)
class RestContractController {
  @Get(serviceStatusRoute)
  getStatus() {
    return serviceStatusSchema.parse({ status: "ok" });
  }

  @Get(openApiRoute)
  getOpenApi() {
    return openApiDocument;
  }
}

@Module({
  controllers: [
    RestContractController,
    PanelEventsController,
    AccountController,
    CustomerAccessController,
    AdminController,
    SitesController,
    McpCredentialsController,
    DraftDeliveryController,
    OwnerPrivacyController,
  ],
})
class ApiModule {}

export async function createApiApplication(events?: PanelEventsDependencies) {
  const account = await createAccountRuntime(process.env);
  try {
    const app = await NestFactory.create(
      {
        module: ApiModule,
        providers: [
          {
            provide: panelEventsDependencies,
            useValue: events ?? account?.events ?? null,
          },
          { provide: accountRuntimeToken, useValue: account },
        ],
      },
      { abortOnError: false, logger: false },
    );
    configureHttpErrors(app);
    app.use(
      (
        request: IncomingMessage,
        response: ServerResponse,
        next: (error?: unknown) => void,
      ) => {
        void applyHttpMaintenance(account, request, response, next).catch(next);
      },
    );
    return app;
  } catch (error) {
    account?.beforeApplicationShutdown();
    await account?.onApplicationShutdown();
    throw error;
  }
}
