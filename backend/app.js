import express from 'express'
import { featureRouter } from './routes/features.js'
import { handleError } from './middlewares/errors.js'
import { restrictedCors, securityHeaders } from './middlewares/security.js'
import { authRouter } from './routes/auth.js'
import { healthRouter } from './routes/health.js'
import { operationsRouter } from './routes/operations.js'

export const app = express()
app.disable('x-powered-by')
app.use(securityHeaders)
app.use(restrictedCors)
app.use(express.json({ limit: '16kb' }))
app.use('/api', healthRouter)
app.use('/api/auth', authRouter)
app.use('/api', featureRouter)
app.use('/api/operaciones', operationsRouter)
app.use(handleError)
