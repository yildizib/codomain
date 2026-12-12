import {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
  ServiceUnavailableException,
} from "@nestjs/common";
import { from, lastValueFrom } from "rxjs";

export class DashboardRequests implements NestInterceptor {
  private accepting = true;
  private readonly pending = new Set<Promise<void>>();

  intercept(_context: ExecutionContext, next: CallHandler) {
    if (!this.accepting) throw new ServiceUnavailableException();

    // Own the handler subscription so canceling the response cannot end the
    // work or remove it from the drain. Nest still handles the result or error.
    const result = lastValueFrom(next.handle());
    const finish = () => {
      this.pending.delete(settled);
    };
    const settled = result.then(finish, finish);
    this.pending.add(settled);
    return from(result);
  }

  stopAccepting() {
    this.accepting = false;
  }

  async drain() {
    await Promise.all(this.pending);
  }
}
