import { Sequelize } from 'sequelize'
import { databasePath } from './env.js'

export const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: databasePath,
  logging: false,
})
