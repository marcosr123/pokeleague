import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;

  constructor(private readonly config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER');
    const pass = config.get<string>('SMTP_PASS');
    this.transporter =
      host && user && pass
        ? createTransport({
            host,
            port: Number(config.get<string>('SMTP_PORT') || 587),
            secure: config.get<string>('SMTP_SECURE') === 'true',
            auth: { user, pass },
          })
        : null;
  }

  async sendPasswordReset(email: string, token: string) {
    if (!this.transporter) {
      this.logger.warn('SMTP não configurado; o token de recuperação não foi enviado por e-mail.');
      return;
    }

    const from = this.config.get<string>('SMTP_FROM') || 'PokéLeague <no-reply@pokeleague.local>';
    const appUrl = this.config.get<string>('APP_URL') || 'http://localhost:4200';
    await this.transporter.sendMail({
      from,
      to: email,
      subject: 'Recuperação de senha - PokéLeague',
      text: `Use este link para redefinir sua senha: ${appUrl}/redefinir-senha?token=${encodeURIComponent(token)}\n\nO link expira em 1 hora.`,
      html: `<p>Use este link para redefinir sua senha:</p><p><a href="${appUrl}/redefinir-senha?token=${encodeURIComponent(token)}">Redefinir senha</a></p><p>O link expira em 1 hora.</p>`,
    });
  }
}
