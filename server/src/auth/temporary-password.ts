import { Reflector } from '@nestjs/core';

const TemporaryPasswordRoute = Reflector.createDecorator<true>();

export const AllowTemporaryPassword = () => TemporaryPasswordRoute(true);

export function allowsTemporaryPassword(
  reflector: Reflector,
  targets: Parameters<Reflector['getAllAndOverride']>[1],
): boolean {
  return reflector.getAllAndOverride(TemporaryPasswordRoute, targets) ?? false;
}
