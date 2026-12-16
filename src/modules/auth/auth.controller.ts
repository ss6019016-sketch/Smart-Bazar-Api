import type { Request, Response } from 'express';
import { actorOf } from '../../middlewares/auth.js';
import { input } from '../../middlewares/validate.js';
import { changePasswordSchema, loginSchema, logoutSchema, profileSchema, refreshSchema } from './auth.schema.js';
import * as auth from './auth.service.js';

const client = (req: Request): auth.ClientInfo => ({ ip: req.ip ?? '', userAgent: req.get('user-agent') ?? '' });

export async function login(req: Request, res: Response): Promise<void> {
  const { body } = input(req, loginSchema);
  res.json(await auth.login(body.email, body.password, body.remember, client(req)));
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const { body } = input(req, refreshSchema);
  res.json(await auth.refresh(body.refreshToken, client(req)));
}

export async function logout(req: Request, res: Response): Promise<void> {
  const { body } = input(req, logoutSchema);
  await auth.logout(req.user, body.refreshToken);
  res.status(204).end();
}

export async function me(req: Request, res: Response): Promise<void> {
  res.json(await auth.me(actorOf(req)));
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const { body } = input(req, profileSchema);
  res.json(await auth.updateProfile(actorOf(req), body));
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const { body } = input(req, changePasswordSchema);
  await auth.changePassword(actorOf(req), body.currentPassword, body.newPassword);
  res.status(204).end();
}
