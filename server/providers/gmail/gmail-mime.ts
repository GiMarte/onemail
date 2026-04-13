import nodemailer from 'nodemailer'

import type { OutboundMessageInput } from '../provider-types.js'

function formatRecipientList(addresses: string[]) {
  return addresses.length > 0 ? addresses.join(', ') : undefined
}

export async function buildGmailRawMessage(input: OutboundMessageInput) {
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'windows',
  })

  const info = await transport.sendMail({
    from: input.from,
    to: formatRecipientList(input.to),
    cc: formatRecipientList(input.cc),
    bcc: formatRecipientList(input.bcc),
    subject: input.subject,
    text: input.bodyText,
    html: input.bodyHtml,
    inReplyTo: input.inReplyTo ?? undefined,
    references: input.references,
    attachments: input.attachments.map((attachment) => ({
      content: attachment.content,
      contentType: attachment.mimeType,
      filename: attachment.fileName,
    })),
  })

  const rawMessage = Buffer.isBuffer(info.message)
    ? info.message
    : Buffer.from(String(info.message), 'utf8')

  transport.close()

  return rawMessage.toString('base64url')
}
