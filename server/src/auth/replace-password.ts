import { type DataSource, Not } from 'typeorm';
import { UserEntity } from '../users/user.entity.js';
import { hashPassword } from './password-hasher.js';
import { SessionEntity } from './session.entity.js';

export async function replacePassword(
  dataSource: DataSource,
  userId: number,
  newPassword: string,
  sessionToKeep?: string,
): Promise<void> {
  const passwordHash = await hashPassword(newPassword);
  await dataSource.transaction(async (manager) => {
    await manager.update(UserEntity, { id: userId }, { passwordHash });
    await manager.delete(SessionEntity, {
      userId,
      ...(sessionToKeep !== undefined && { id: Not(sessionToKeep) }),
    });
  });
}
