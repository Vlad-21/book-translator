import type { Api, Context } from 'grammy';

// In-memory mapping: threadId → userId
export const threadUserMap = new Map<number, string>();

function getSupportGroupId(): number {
  const id = process.env.SUPPORT_GROUP_ID;
  if (!id) throw new Error('SUPPORT_GROUP_ID is not set');
  return parseInt(id, 10);
}

export async function createSupportTopic(
  api: Api,
  userId: string,
  username?: string,
): Promise<number> {
  const groupId = getSupportGroupId();
  const name = username ? `@${username}` : `User ${userId}`;

  const topic = await api.createForumTopic(groupId, `💬 ${name}`);
  const threadId = topic.message_thread_id;

  threadUserMap.set(threadId, userId);

  await api.sendMessage(
    groupId,
    `👤 Новий запит від ${name} (ID: ${userId})`,
    { message_thread_id: threadId },
  );

  return threadId;
}

export async function forwardToAdmin(api: Api, ctx: Context): Promise<void> {
  const groupId = getSupportGroupId();
  const userId = String(ctx.from?.id ?? '');
  const username = ctx.from?.username;

  let threadId: number | undefined;
  for (const [tid, uid] of threadUserMap.entries()) {
    if (uid === userId) {
      threadId = tid;
      break;
    }
  }

  if (!threadId) {
    threadId = await createSupportTopic(api, userId, username);
  }

  if (ctx.message?.text) {
    await api.sendMessage(groupId, ctx.message.text, {
      message_thread_id: threadId,
    });
  } else if (ctx.message?.document || ctx.message?.photo) {
    await api.forwardMessage(groupId, ctx.chat!.id, ctx.message.message_id, {
      message_thread_id: threadId,
    } as Parameters<typeof api.forwardMessage>[3]);
  }
}

export async function forwardToUser(api: Api, ctx: Context): Promise<void> {
  const threadId = ctx.message?.message_thread_id;
  if (!threadId) return;

  const userId = threadUserMap.get(threadId);
  if (!userId) return;

  const userChatId = parseInt(userId, 10);

  if (ctx.message?.text) {
    await api.sendMessage(userChatId, `💬 Підтримка:\n\n${ctx.message.text}`);
  } else if (ctx.message) {
    await api.forwardMessage(userChatId, ctx.chat!.id, ctx.message.message_id);
  }
}
