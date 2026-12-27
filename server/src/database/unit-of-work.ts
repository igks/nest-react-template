import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import {
  DataSource,
  type EntityManager,
  type EntityTarget,
  type ObjectLiteral,
  type Repository,
} from 'typeorm';

@Injectable()
export class UnitOfWork {
  private readonly active = new AsyncLocalStorage<EntityManager>();

  constructor(private readonly dataSource: DataSource) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active.getStore()) {
      return work();
    }
    return this.dataSource.transaction((manager) =>
      this.active.run(manager, work),
    );
  }

  repository<T extends ObjectLiteral>(entity: EntityTarget<T>): Repository<T> {
    const manager = this.active.getStore() ?? this.dataSource.manager;
    return manager.getRepository(entity);
  }
}
