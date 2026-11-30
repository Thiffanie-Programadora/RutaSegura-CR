import { Router } from 'express'
import { operationsSummary } from '../controllers/operations.js'
import { allowRoles, authenticate } from '../middlewares/auth.js'

export const operationsRouter = Router()

operationsRouter.get('/resumen', authenticate, allowRoles('admin', 'auditor'), operationsSummary)
