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

@Module({ controllers: [RestContractController] })
class ApiModule {}

export function createApiApplication() {
  return NestFactory.create(ApiModule, { abortOnError: false, logger: false });
}
