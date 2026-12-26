import * as chatService from './chat.service.js';

export async function postChatHandler(req, res) {
  const message = await chatService.postMessage(req.params.id, req.user, req.body);
  res.status(201).json({ message });
}

export async function listChatHandler(req, res) {
  res.json({ messages: await chatService.listMessages(req.params.id) });
}
