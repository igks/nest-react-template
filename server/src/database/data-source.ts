import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadDatabaseConfig } from '../config/load-config.js';
import { databaseOptions } from './database-options.js';

const options = await databaseOptions(loadDatabaseConfig());

export default new DataSource(options);
