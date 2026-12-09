import { Sequelize } from 'sequelize'
import { dbConfig } from './env.js'

export const sequelize = new Sequelize(dbConfig.database, dbConfig.user, dbConfig.password, {
  host: dbConfig.host,
  port: dbConfig.port,
  dialect: 'mysql',
  logging: false,
  dialectOptions: {
    allowPublicKeyRetrieval: true,
    decimalNumbers: true,
  },
})
