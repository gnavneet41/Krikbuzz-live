export function createAuthController(service) {
  return {
    async signup(req, res) {
      res.status(201).json(await service.signup(req.body, req.get("X-Admin-Bootstrap-Token")));
    },
    async login(req, res) {
      res.json(await service.login(req.body));
    },
    me(req, res) {
      res.json({ user: req.user });
    },
    adminCheck(req, res) {
      res.json({ allowed: true, role: req.user.role });
    }
  };
}
