import {
  Column,
  type EntitySubscriberInterface,
  EventSubscriber,
  PrimaryGeneratedColumn,
  type UpdateEvent,
} from 'typeorm';

export abstract class AuditableEntity {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id!: number;

  @Column({
    name: 'created_at',
    type: 'datetime',
    precision: 3,
    default: () => '(UTC_TIMESTAMP(3))',
  })
  createdAt!: Date;

  @Column({ name: 'created_by', type: 'int', unsigned: true, nullable: true })
  createdBy!: number | null;

  @Column({
    name: 'updated_at',
    type: 'datetime',
    precision: 3,
    default: () => '(UTC_TIMESTAMP(3))',
  })
  updatedAt!: Date;

  @Column({ name: 'updated_by', type: 'int', unsigned: true, nullable: true })
  updatedBy!: number | null;
}

@EventSubscriber()
export class UpdatedAtSubscriber implements EntitySubscriberInterface<AuditableEntity> {
  listenTo() {
    return AuditableEntity;
  }

  beforeUpdate({ entity }: UpdateEvent<AuditableEntity>): void {
    if (entity) {
      entity.updatedAt = new Date();
    }
  }
}
