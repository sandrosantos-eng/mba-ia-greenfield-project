import { registerAs } from '@nestjs/config';
import databaseConfig from './database.config';

export default registerAs('queue', () => {
  const db = databaseConfig();
  return {
    connectionString: `postgres://${db.username}:${db.password}@${db.host}:${db.port}/${db.name}`,
  };
});
