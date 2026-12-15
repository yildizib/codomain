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

@Module({ controllers: [RestContractController, PanelEventsController] })
class ApiModule {}

export async function createApiApplication(events?: PanelEventsDependencies) {
  const app = await NestFactory.create(
    {
      module: ApiModule,
      providers: [
        { provide: panelEventsDependencies, useValue: events ?? null },
      ],
    },
    { abortOnError: false, logger: false },
  );
  configureHttpErrors(app);
  return app;
}
