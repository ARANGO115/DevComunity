import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import {
  ModerationNoticeDetails,
  moderationNoticeTemplate,
} from "./templates/moderation-notice.template";
import { newCommentTemplate } from "./templates/new-comment.template";

@Injectable()
export class MailService {
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;

  constructor(config: ConfigService) {
    const port = config.getOrThrow<number>("MAIL_PORT");
    this.from = config.getOrThrow<string>("MAIL_FROM");
    this.transporter = nodemailer.createTransport({
      host: config.getOrThrow<string>("MAIL_HOST"),
      port,
      secure: port === 465,
      auth: {
        user: config.getOrThrow<string>("MAIL_USER"),
        pass: config.getOrThrow<string>("MAIL_PASS"),
      },
    });
  }

  async sendNewCommentNotification(
    to: string,
    postTitle: string,
    commenterName: string,
    excerpt: string,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: "Nuevo comentario en tu publicación",
      html: newCommentTemplate(postTitle, commenterName, excerpt),
    });
  }

  async sendModerationNotice(
    to: string,
    details: ModerationNoticeDetails,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: "Aviso de moderación de contenido - DevCommunity",
      html: moderationNoticeTemplate(details),
    });
  }
}
