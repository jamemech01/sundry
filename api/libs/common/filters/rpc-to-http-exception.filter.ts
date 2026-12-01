import {
  ArgumentsHost,
  Catch,
  HttpException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

interface RpcHttpException {
  __rpcHttpException: true;
  statusCode: number;
  response: string | object;
}

function isRpcHttpException(
  exception: unknown,
): exception is RpcHttpException {
  if (!exception || typeof exception !== 'object') {
    return false;
  }

  const error = exception as Record<string, unknown>;

  return (
    error.__rpcHttpException === true &&
    typeof error.statusCode === 'number' &&
    error.statusCode >= 400 &&
    error.statusCode <= 599 &&
    (typeof error.response === 'string' ||
      (typeof error.response === 'object' &&
        error.response !== null))
  );
}

@Catch()
export class RpcToHttpExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const rpcError =
      exception && typeof exception === 'object'
        ? (exception as Record<string, unknown>).error
        : undefined;

    if (isRpcHttpException(rpcError)) {
      super.catch(
        new HttpException(
          rpcError.response,
          rpcError.statusCode,
        ),
        host,
      );
      return;
    }

    super.catch(exception, host);
  }
}
