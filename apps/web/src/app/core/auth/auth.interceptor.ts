import {
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SessionService } from './session.service';

function isAuthEndpoint(url: string): boolean {
  return /\/api\/auth\/(login|register|refresh|logout)(?:\?|$)/.test(url);
}

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const router = inject(Router);
  const token = session.accessToken();
  const authenticatedRequest = request.clone({
    withCredentials: true,
    ...(token ? { setHeaders: { Authorization: `Bearer ${token}` } } : {}),
  });

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        !request.url.includes('/api/') ||
        isAuthEndpoint(request.url)
      ) {
        return throwError(() => error);
      }

      return from(session.refreshAccessToken()).pipe(
        switchMap((refreshed) => {
          if (!refreshed) {
            void router.navigate(['/entrar'], {
              queryParams: { returnUrl: router.url },
            });
            return throwError(() => error);
          }
          const renewedRequest = request.clone({
            withCredentials: true,
            setHeaders: {
              Authorization: `Bearer ${session.accessToken()}`,
            },
          });
          return next(renewedRequest);
        }),
        catchError((refreshError: unknown) => {
          if (
            refreshError instanceof HttpErrorResponse &&
            refreshError.status === 401
          ) {
            void router.navigate(['/entrar'], {
              queryParams: { returnUrl: router.url },
            });
            return throwError(() => error);
          }
          return throwError(() => refreshError);
        }),
      );
    }),
  );
};
