export const json = (handler, status = 200) => async (req, res) => {
  const value = await handler(req)
  if (status === 204) return res.sendStatus(204)
  res.status(status).json(value)
}
