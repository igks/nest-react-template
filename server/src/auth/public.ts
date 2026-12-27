import { Reflector } from '@nestjs/core';

const PublicRoute = Reflector.createDecorator<true>();

export const Public = () => PublicRoute(true);

export function isPublic(
  reflector: Reflector,
  targets: Parameters<Reflector['getAllAndOverride']>[1],
): boolean {
  return reflector.getAllAndOverride(PublicRoute, targets) ?? false;
}
