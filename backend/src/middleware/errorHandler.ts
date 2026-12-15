import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  void _next;
  if (process.env.NODE_ENV !== 'production') {
    console.error(err);
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ message: 'Invalid JSON request body.' });
  }
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const statusCode = Number((err as { statusCode?: unknown }).statusCode);
    if (Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 500) {
      return res.status(statusCode).json({ message: err instanceof Error ? err.message : 'Request rejected.' });
    }
  }
  return res.status(500).json({ message: 'Internal server error.' });
}
