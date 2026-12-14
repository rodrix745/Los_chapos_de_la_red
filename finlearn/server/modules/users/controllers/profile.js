import { profileView } from '../views/users.js'

// GET /api/v1/users/me
export async function profile(req, res) {
  res.status(200).json(profileView(req.user))
}
