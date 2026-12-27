import { Body, Controller, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiDefaultResponse } from '@nestjs/swagger';
import { ErrorBody } from '../http/error-filter.js';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiDefaultResponse({ type: ErrorBody })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiCreatedResponse()
  register(@Body() { email, password }: RegisterDto): Promise<void> {
    return this.auth.register(email, password);
  }
}
