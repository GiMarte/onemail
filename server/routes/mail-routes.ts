import { Buffer } from 'node:buffer'

import multer from 'multer'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'

import { MailService } from '../services/mail-service.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 10,
    fileSize: 5 * 1024 * 1024,
  },
})
const uploadMailPayload = upload.any()

const composeSchema = z.object({
  accountId: z.string().min(1),
  subject: z.string().min(1),
  bodyText: z.string().default(''),
  bodyHtml: z.string().default(''),
})

const replySchema = z.object({
  threadId: z.string().min(1),
  bodyText: z.string().default(''),
  bodyHtml: z.string().default(''),
})

const threadActionSchema = z.object({
  threadId: z.string().min(1),
})

function normalizeStringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry))
  }

  if (typeof value === 'string') {
    if (value.trim().length === 0) {
      return []
    }

    try {
      const parsed = JSON.parse(value)

      if (Array.isArray(parsed)) {
        return parsed.map((entry) => String(entry))
      }
    } catch {
      // Fall back to comma-separated input when the string is not JSON.
    }

    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
  }

  return []
}

function normalizeAttachments(files: Express.Multer.File[] | undefined) {
  return (files ?? []).map((file) => ({
    fileName: file.originalname,
    mimeType: file.mimetype || 'application/octet-stream',
    content: Buffer.from(file.buffer),
  }))
}

function runAttachmentUpload(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  uploadMailPayload(request, response, (error) => {
    if (!error) {
      next()
      return
    }

    if (error instanceof multer.MulterError) {
      const message =
        error.code === 'LIMIT_FILE_SIZE'
          ? 'Attachment exceeds 5 MB upload limit'
          : error.code === 'LIMIT_FILE_COUNT'
            ? 'Too many attachments in one request'
            : 'Invalid attachment upload payload'
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400

      response.status(status).json({ error: message })
      return
    }

    next(error)
  })
}

export function createMailRoutes(input: { mailService: MailService }) {
  const router = Router()

  router.get('/mail/threads', (_request, response) => {
    response.json({
      threads: input.mailService.listThreads(),
    })
  })

  router.get('/mail/threads/:threadId', (request, response) => {
    try {
      response.json(input.mailService.getThreadDetail(request.params.threadId))
    } catch (error) {
      response.status(404).json({
        error: error instanceof Error ? error.message : 'Thread not found',
      })
    }
  })

  router.post('/mail/refresh', async (_request, response) => {
    try {
      const result = await input.mailService.syncAllAccounts()
      response.json(result)
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Refresh failed',
      })
    }
  })

  router.post('/mail/reply', runAttachmentUpload, async (request, response) => {
    const parsed = replySchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid reply payload',
      })
      return
    }

    try {
      await input.mailService.sendReply({
        ...parsed.data,
        attachments: normalizeAttachments(request.files as Express.Multer.File[] | undefined),
      })

      response.json({ ok: true })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Reply failed',
      })
    }
  })

  router.post('/mail/compose', runAttachmentUpload, async (request, response) => {
    const parsed = composeSchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid compose payload',
      })
      return
    }

    try {
      await input.mailService.sendCompose({
        ...parsed.data,
        to: normalizeStringArray(request.body.to),
        cc: normalizeStringArray(request.body.cc),
        bcc: normalizeStringArray(request.body.bcc),
        attachments: normalizeAttachments(request.files as Express.Multer.File[] | undefined),
      })

      response.json({ ok: true })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Compose failed',
      })
    }
  })

  router.post('/mail/actions/read', async (request, response) => {
    const parsed = threadActionSchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid mark-read payload',
      })
      return
    }

    try {
      await input.mailService.markThreadRead(parsed.data.threadId)
      response.json({ ok: true })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Mark read failed',
      })
    }
  })

  router.post('/mail/actions/archive', async (request, response) => {
    const parsed = threadActionSchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid archive payload',
      })
      return
    }

    try {
      await input.mailService.archiveThread(parsed.data.threadId)
      response.json({ ok: true })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Archive failed',
      })
    }
  })

  router.post('/mail/actions/delete', async (request, response) => {
    const parsed = threadActionSchema.safeParse(request.body)

    if (!parsed.success) {
      response.status(400).json({
        error: 'Invalid delete payload',
      })
      return
    }

    try {
      await input.mailService.deleteThread(parsed.data.threadId)
      response.json({ ok: true })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Delete failed',
      })
    }
  })

  router.get('/mail/attachments/:attachmentId', async (request, response) => {
    try {
      const attachment = await input.mailService.downloadAttachment(
        request.params.attachmentId,
      )

      response.type(attachment.mimeType)
      response.setHeader(
        'Content-Disposition',
        `attachment; filename="${attachment.fileName}"`,
      )
      response.send(attachment.content)
    } catch (error) {
      response.status(404).json({
        error: error instanceof Error ? error.message : 'Attachment not found',
      })
    }
  })

  return router
}
