import { ConfigService } from "@nestjs/config";
import * as nodemailer from "nodemailer";
import { MailService } from "../src/mail/mail.service";

jest.mock("nodemailer", () => ({
  createTransport: jest.fn(),
}));

describe("MailService", () => {
  const sendMail = jest.fn();
  const settings: Record<string, string | number> = {
    MAIL_HOST: "smtp.example.com",
    MAIL_PORT: 587,
    MAIL_USER: "smtp-user",
    MAIL_PASS: "smtp-password",
    MAIL_FROM: "no-reply@example.com",
  };
  let service: MailService;

  beforeEach(() => {
    jest.clearAllMocks();
    sendMail.mockResolvedValue({});
    (nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });
    const config = {
      getOrThrow: (name: string) => settings[name],
    } as unknown as ConfigService;
    service = new MailService(config);
  });

  it("sends an HTML notification with the agreed subject and details", async () => {
    await service.sendNewCommentNotification(
      "author@example.com",
      "Ideas <para todos>",
      "Grace & Hopper",
      "Contenido del comentario",
    );

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: "smtp.example.com",
      port: 587,
      secure: false,
      auth: { user: "smtp-user", pass: "smtp-password" },
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: "no-reply@example.com",
      to: "author@example.com",
      subject: "Nuevo comentario en tu publicación",
      html: expect.stringContaining(
        "Ideas &lt;para todos&gt;",
      ),
    });
    const html = sendMail.mock.calls[0][0].html as string;
    expect(html).toContain("Grace &amp; Hopper");
    expect(html).toContain("Contenido del comentario");
  });
});
