import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  /** GET /api/health : Docker vérifie ainsi que le serveur répond. */
  @Get()
  check() {
    return { status: 'ok' };
  }
}
