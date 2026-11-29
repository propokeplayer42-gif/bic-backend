import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const signToken = (empleado) =>
  jwt.sign({ rol: empleado.rol }, config.jwtSecret, {
    subject: empleado.numero,
    expiresIn: config.jwtExpiresIn,
  });

export const verifyToken = (token) => jwt.verify(token, config.jwtSecret);
