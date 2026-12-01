import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { Observable, throwError } from 'rxjs';

@Catch(HttpException)
export class HttpToRpcExceptionFilter
  implements ExceptionFilter<HttpException>
{
  catch(
    exception: HttpException,
    _host: ArgumentsHost,
  ): Observable<never> {
    return throwError(
      () =>
        new RpcException({
          __rpcHttpException: true,
          statusCode: exception.getStatus(),
          response: exception.getResponse(),
        }),
    );
  }
}
