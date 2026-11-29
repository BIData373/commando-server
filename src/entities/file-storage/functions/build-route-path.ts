import type { RouteParameters } from 'express-serve-static-core';
import { compile } from 'path-to-regexp';

export function buildRoutePath<T extends string>(route: T, params: RouteParameters<T>) {
  return compile(route)(params);
}
