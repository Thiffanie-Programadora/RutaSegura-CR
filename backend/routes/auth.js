import { Router } from 'express'
import { currentUser, endSession, getPolicies, register, startSession } from '../controllers/auth.js'
import { authenticate } from '../middlewares/auth.js'
import { limitAuthAttempts } from '../middlewares/rate-limit.js'
import { validateLogin, validateRegistration } from '../middlewares/validation.js'

export const authRouter = Router()

authRouter.get('/politicas', getPolicies)
authRouter.post('/registro', limitAuthAttempts, validateLogin, validateRegistration, register)
authRouter.post('/login', limitAuthAttempts, validateLogin, startSession)
authRouter.get('/yo', authenticate, currentUser)
authRouter.post('/logout', authenticate, endSession)
