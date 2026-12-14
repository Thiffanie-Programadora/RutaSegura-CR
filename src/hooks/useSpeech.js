import { createContext, useContext } from 'react'

export const SpeechContext = createContext(null)

export function useSpeech() {
  return useContext(SpeechContext)
}
