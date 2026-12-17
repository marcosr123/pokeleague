import { HttpErrorResponse } from '@angular/common/http';

export function getApiErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) {
    return 'Ocorreu um erro inesperado. Tente novamente.';
  }
  if (error.status === 429) return 'Muitas solicitações. Aguarde um momento e tente novamente.';
  const message = (error.error as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) {
    return message.filter((item): item is string => typeof item === 'string').join(' ');
  }
  if (typeof message === 'string') return message;
  if (error.status === 0) return 'Não foi possível conectar à API.';
  return `A solicitação falhou (HTTP ${error.status}).`;
}
