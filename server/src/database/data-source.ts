import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { loadDatabaseConfig } from '../config/load-config.js';
import { databaseOptions } from './database-options.js';

export default new DataSource(await databaseOptions(loadDatabaseConfig()));
