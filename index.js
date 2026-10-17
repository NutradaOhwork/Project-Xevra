require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { detectAndConvert } = require("./services/keyboard");
const { createCommunityAuth } = require("./services/community-auth");
const { parseAndExecute } = require("./services/commands");
const { synthesize, setVoice, listVoices } = require("./services/tts");
const {
  chatWithXevra,
  setXevraChatEnabled,
  XevraChatBusyError,
  XevraChatDisabledError,
} = require("./services/xevraChat");
const {
  joinVoiceChannel, createAudioPlayer, createAudioResource,
  AudioPlayerStatus, VoiceConnectionStatus, entersState, StreamType,
} = require("@discordjs/voice");

const TEXT_XEVRA_ALIAS_REGEX = /(^|\s)@xevra(?:\.gpt)?(?=$|[\s,!?])/iu;
const TEXT_XEVRA_ALIAS_GLOBAL_REGEX = /(^|\s)@xevra(?:\.gpt)?(?=$|[\s,!?])/giu;

// Debug: Show environment
console.log("🔍 Environment Check:");
console.log(`  BOT_TOKEN: ${process.env.BOT_TOKEN ? "✅ Found" : "❌ MISSING"}`);
console.log(`  PORT: ${process.env.PORT || "3000"}`);

if (!process.env.BOT_TOKEN) {
  console.error("❌ FATAL: BOT_TOKEN ไม่พบ!");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildVoiceStates,
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.Channel],
});

const chatSlashCommand = new SlashCommandBuilder()
  .setName("chat")
  .setDescription("เปิดหรือปิดระบบโต้ตอบของ Xevra")
  .addSubcommand((subcommand) => subcommand
    .setName("on")
    .setDescription("เปิดระบบโต้ตอบของเซฟร่า"))
  .addSubcommand((subcommand) => subcommand
    .setName("off")
    .setDescription("ปิดระบบโต้ตอบของเซฟร่า"));

async function registerSlashCommands() {
  const guildId = process.env.XEVRA_COMMAND_GUILD_ID?.trim() || undefined;
  const commands = await client.application.commands.fetch({ guildId, force: true });
  const existingChatCommand = commands.find((command) => command.name === "chat");

  if (existingChatCommand) {
    await client.application.commands.edit(existingChatCommand.id, chatSlashCommand.toJSON(), guildId);
  } else {
    await client.application.commands.create(chatSlashCommand.toJSON(), guildId);
  }

  console.log(`✅ Registered /chat command (${guildId ? `guild ${guildId}` : "global"})`);
}

// Monitor connection state
client.on("error", (err) => {
  console.error("❌ Client Error:", err.message);
});

client.on("warn", (info) => {
  console.warn("⚠️  Warning:", info);
});

// Connection events
client.on("shardConnect", (id) => {
  console.log(`🔗 Shard ${id} connected`);
});

client.on("shardDisconnect", (_, id) => {
  console.log(`❌ Shard ${id} disconnected`);
});

client.once("ready", async () => {
  console.log(`✅ Bot พร้อมแล้ว! logged in as ${client.user.tag}`);
  console.log(`🎯 Listening for messages...`);
  try {
    await registerSlashCommands();
  } catch (err) {
    console.error("❌ Slash command registration failed:", err.message);
  }
});

client.on("shardError", console.error)
client.on("error", console.error)

/* ══ TTS SESSION ══ */
// guildId → { connection, player, textChannelId, voiceChannelId, queue, speaking }
const ttsSessions = new Map();

function queueTTS(session, text, guildId) {
  session.queue.push(text);
  if (!session.speaking) processQueue(session, guildId);
}

async function processQueue(session, guildId) {
  if (!session.queue.length) { session.speaking = false; return; }
  session.speaking = true;
  const text = session.queue.shift();
  try {
    const stream = await synthesize(text, guildId);
    if (!stream) { processQueue(session, guildId); return; }
    const resource = createAudioResource(stream, { inputType: StreamType.OggOpus });
    session.player.play(resource);
    session.player.once(AudioPlayerStatus.Idle, () => processQueue(session, guildId));
  } catch (err) {
    console.error("❌ TTS processQueue error:", err);
    session.speaking = false;
  }
}

function getVoiceFacts(msg) {
  if (!msg.guild) return "ไม่มีข้อมูล VC เพราะผู้ใช้กำลังคุยผ่าน DM";

  const session = ttsSessions.get(msg.guild.id);
  const memberVoiceChannel = msg.member?.voice?.channel;
  const voiceChannel = session
    ? msg.guild.channels.cache.get(session.voiceChannelId)
    : memberVoiceChannel;

  if (!voiceChannel?.members) {
    return "Xevra ไม่ได้อยู่ใน VC และไม่มี VC ที่ตรวจสอบได้ในข้อความนี้";
  }

  const members = [...voiceChannel.members.values()];
  const humanCount = members.filter((member) => !member.user.bot).length;
  const botCount = members.filter((member) => member.user.bot).length;
  const xevraInVoice = members.some((member) => member.user.id === client.user?.id);

  return [
    `voiceChannel=${voiceChannel.name || voiceChannel.id}`,
    `humanCount=${humanCount}`,
    `botCount=${botCount}`,
    `totalCount=${members.length}`,
    `xevraInVoice=${xevraInVoice}`,
  ].join(" | ");
}

function getSafeDisplayName(msg) {
  const displayName = msg.member?.displayName
    || msg.author.globalName
    || msg.author.username
    || "";

  return String(displayName)
    .replace(/[<>@\r\n]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function getImageAttachments(message) {
  const attachments = message?.attachments
    ? [...message.attachments.values()]
    : [];

  return attachments
    .filter((attachment) => {
      const contentType = String(attachment.contentType || "").toLowerCase();
      const name = String(attachment.name || attachment.url || "");
      return contentType.startsWith("image/")
        || /\.(?:png|jpe?g|webp|heic|heif|gif|avif)(?:\?|$)/i.test(name);
    })
    .slice(0, 3)
    .map((attachment) => ({
      url: attachment.url,
      contentType: attachment.contentType,
      size: attachment.size,
    }));
}

function mergeImageAttachmentLists(...lists) {
  const seen = new Set();
  return lists
    .flat()
    .filter((attachment) => {
      if (!attachment?.url || seen.has(attachment.url)) return false;
      seen.add(attachment.url);
      return true;
    })
    .slice(0, 3);
}

function personalizeGreeting(reply, msg, body) {
  if (!/^(?:สวัสดี|หวัดดี|ดีจ้า|ฮัลโหล|ฮาย|ฮ๊าย|hello|hi|hey)/iu.test(body.trim())) {
    return reply;
  }

  const displayName = getSafeDisplayName(msg);
  if (!displayName || reply.includes(displayName)) return reply;

  const greeting = reply.match(/^สวัสดี(?:ค่ะ|ครับ)?\s*~?\s*/iu);
  if (!greeting) return reply;

  return `${greeting[0]}${displayName} ${reply.slice(greeting[0].length)}`.trim();
}

function isTranslationRequest(body) {
  return /^(?:แปล|translate|fix)(?:\s|$)/iu.test(body.trim());
}

const XEVRA_REACTION_RULES = [
  { pattern: /ซิกเซเว่น|brainrot|อัลฟ่า/iu, emoji: "😎" },
  { pattern: /555+|ฮ่า|ตลก|ขำ/iu, emoji: "😂" },
  { pattern: /หลอน|กลัว|สยอง|ผี/iu, emoji: "💀" },
  { pattern: /โถ่|ไม่ได้|ใช้ไม่ได้|งอน|หงุดหงิด/iu, emoji: "🙄" },
  { pattern: /ขอบคุณ|ขอบใจ|รัก|น่ารัก/iu, emoji: "🖤" },
  { pattern: /ทำไม|อะไร|เหรอ|ไหม|กี่/iu, emoji: "🤔" },
];

async function reactAsXevra(msg, body) {
  const source = body || "";
  const reaction = XEVRA_REACTION_RULES.find((rule) => rule.pattern.test(source))?.emoji;
  if (!reaction) return;

  try {
    await msg.react(reaction);
  } catch (error) {
    console.warn("⚠️ Xevra reaction unavailable:", error.message);
  }
}

function cleanConversationContent(content) {
  return String(content || "")
    .replace(/<@!?\d+>/g, "")
    .trim();
}

function getConversationHistoryEntry(message) {
  const content = cleanConversationContent(message?.content);
  if (!content) return null;

  if (message.author?.id === client.user?.id) {
    return { role: "assistant", content };
  }

  if (message.author?.bot) return null;

  const displayName = getSafeDisplayName(message) || "ผู้ใช้";
  return { role: "user", content: `${displayName}: ${content}` };
}

async function getConversationContext(startMessage) {
  const history = [];
  const visited = new Set();
  let current = startMessage;
  let rootMessage = startMessage;
  let conversationId = startMessage?.id || null;

  // จำกัดความลึกเพื่อไม่ให้ Reply chain ยาวผิดปกติทำให้บอทเรียก Discord API รัว ๆ
  for (let depth = 0; current && depth < 16; depth += 1) {
    if (!current.id || visited.has(current.id)) break;
    visited.add(current.id);
    conversationId = current.id;
    rootMessage = current;

    const entry = getConversationHistoryEntry(current);
    if (entry) history.unshift(entry);

    const parentId = current.reference?.messageId;
    if (!parentId) break;

    try {
      current = await current.channel.messages.fetch(parentId);
    } catch (error) {
      console.warn("⚠️ Xevra conversation parent unavailable:", error.message);
      break;
    }
  }

  return {
    conversationId,
    history,
    rootImageAttachments: getImageAttachments(rootMessage),
  };
}

async function replyAsXevra(
  msg,
  body,
  conversationHistory = null,
  replyContext = null,
  conversationId = null,
  imageAttachments = [],
) {
  if (!body && !replyContext && imageAttachments.length === 0) {
    await msg.reply("เรียกเซฟร่าเหรอคะ~ มีอะไรอยากถามหรือคุยด้วยไหม");
    return;
  }

  try {
    await msg.channel.sendTyping();
    const userMessage = body || (imageAttachments.length > 0
      ? "ช่วยดูรูปภาพที่แนบมานี้ให้หน่อย"
      : "ช่วยตอบข้อความที่ถูก Reply นี้ให้หน่อย");
    const rawReply = await chatWithXevra({
      guildId: msg.guild?.id,
      channelId: msg.channelId,
      userId: msg.author.id,
      conversationId,
      speakerName: getSafeDisplayName(msg),
      imageAttachments,
      userMessage,
      voiceContext: getVoiceFacts(msg),
      conversationHistory,
      replyContext,
    });
    const reply = personalizeGreeting(rawReply, msg, body);

    if (!reply) {
      await msg.reply("เซฟร่าขอคิดแป๊บนึงนะคะ...");
      return;
    }

    await msg.reply(reply);
    await reactAsXevra(msg, body);
    const session = ttsSessions.get(msg.guild?.id);
    if (session && msg.guild) queueTTS(session, reply, msg.guild.id);
  } catch (error) {
    if (error instanceof XevraChatBusyError) {
      await msg.reply("เดี๋ยวก่อนนะคะ เซฟร่ากำลังคิดอยู่~");
      return;
    }
    if (error instanceof XevraChatDisabledError) {
      await msg.reply("ตอนนี้ระบบคุยเล่นของเซฟร่ายังปิดอยู่ค่ะ");
      return;
    }

    console.error("❌ Xevra chat error:", error);
    await msg.reply("เซฟร่าระบบรวนนิดหน่อยค่ะ ลองถามใหม่อีกทีนะคะ");
  }
}

// ออก VC อัตโนมัติเมื่อไม่มีคนเหลือ
client.on("voiceStateUpdate", (oldState) => {
  const session = ttsSessions.get(oldState.guild.id);
  if (!session) return;
  const vc = oldState.guild.channels.cache.get(session.voiceChannelId);
  const humans = vc?.members?.filter(m => !m.user.bot).size ?? 0;
  if (humans === 0) {
    session.connection.destroy();
    ttsSessions.delete(oldState.guild.id);
    console.log(`🔇 TTS session ended (empty VC) in guild ${oldState.guild.id}`);
  }
});

client.on("messageCreate", async (msg) => {
  if (msg.author.bot) return;

  const isDirectMessage = !msg.guild;
  const hasTextXevraAlias = TEXT_XEVRA_ALIAS_REGEX.test(msg.content);
  const isMentioned = isDirectMessage || msg.mentions.has(client.user) || hasTextXevraAlias;
  let referencedMessage = null;

  if (msg.reference?.messageId) {
    try {
      referencedMessage = await msg.channel.messages.fetch(msg.reference.messageId);
    } catch (err) {
      console.error("❌ Xevra reply context error:", err.message);
    }
  }

  const isReplyToXevra = referencedMessage?.author.id === client.user?.id;

  // auto-read ถ้าอยู่ใน TTS session channel และไม่ได้ mention บอท
  const session = ttsSessions.get(msg.guild?.id);
  if (session && msg.channelId === session.textChannelId && !isMentioned && !isReplyToXevra) {
    const text = msg.content.trim();
    if (text) queueTTS(session, text, msg.guild.id);
    return;
  }

  // ในเซิร์ฟเวอร์ต้องแท็กบอท หรือ Reply ต่อข้อความของ Xevra ก็ได้
  if (!isMentioned && !isReplyToXevra) return;

  const body = msg.content
    .replace(/<@!?\d+>/g, "")
    .replace(TEXT_XEVRA_ALIAS_GLOBAL_REGEX, "$1")
    .trim();
  const wantsTranslation = isTranslationRequest(body);

  // Chat toggle: @Xevra chat on/off (เฉพาะผู้ดูแลเซิร์ฟเวอร์)
  const chatToggle = body.match(/^chat\s+(on|off)$/i);
  if (chatToggle) {
    if (!msg.guild) {
      await msg.reply("คำสั่งนี้ใช้ได้เฉพาะในเซิร์ฟเวอร์นะคะ");
      return;
    }

    const canManageChat = msg.member?.permissions.has(PermissionFlagsBits.ManageGuild)
      || msg.member?.permissions.has(PermissionFlagsBits.Administrator);
    if (!canManageChat) {
      await msg.reply("คำสั่งนี้ให้ผู้ดูแลเซิร์ฟเวอร์ใช้เท่านั้นค่ะ");
      return;
    }

    const enabled = chatToggle[1].toLowerCase() === "on";
    setXevraChatEnabled(msg.guild.id, enabled);
    await msg.reply(enabled
      ? "เปิดระบบโต้ตอบของเซฟร่าแล้วค่ะ~"
      : "ปิดระบบโต้ตอบของเซฟร่าแล้วค่ะ");
    return;
  }

  // Reply ต่อข้อความของ Xevra = สนทนาต่อ แม้ไม่ต้องแท็กซ้ำ
  if (isReplyToXevra && !wantsTranslation) {
    const referencedContent = cleanConversationContent(referencedMessage.content);
    const conversation = await getConversationContext(referencedMessage);
    await replyAsXevra(
      msg,
      body,
      conversation.history,
      referencedContent,
      conversation.conversationId,
      mergeImageAttachmentLists(
        getImageAttachments(msg),
        conversation.rootImageAttachments,
      ),
    );
    return;
  }

  // Reply ต่อข้อความของคนอื่น + @Xevra = ให้เซฟร่าตอบข้อความนั้น
  if (referencedMessage && isMentioned && !wantsTranslation) {
    const referencedContent = cleanConversationContent(referencedMessage.content);
    const conversation = await getConversationContext(referencedMessage);
    await replyAsXevra(
      msg,
      body,
      conversation.history,
      referencedContent,
      conversation.conversationId,
      mergeImageAttachmentLists(
        getImageAttachments(msg),
        getImageAttachments(referencedMessage),
        conversation.rootImageAttachments,
      ),
    );
    return;
  }

  // ถ้าไม่ได้ reply → command
  if (!msg.reference) {
    // 🎰 Advanced Slot Machine
    if (/^slot(s|สล็อต)?$/i.test(body) || /^สล็อต$/.test(body)) {
      const EMOJIS = ["🍒","🍋","⭐","🍇","🔔","💎","🍀","🎯"];
      const randomEmoji = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)];
      const render = (a, b, c) =>
        `╔══ 🎰 SLOT 🎰 ══╗\n┃ ${a} │ ${b} │ ${c} ┃\n╚════════════╝`;
      const chatter = [
        "กำลังปั่นโชคชะตา...",
        "ขอให้ไม่เกลือ...",
        "ลุ้น...",
        "เครื่องกำลังประมวลผล...",
        "ใกล้หยุดแล้ว...",
        "เครื่องเริ่มร้อนแล้ว...",
      ];
      let reels = [randomEmoji(), randomEmoji(), randomEmoji()];
      const sent = await msg.reply(`${render(...reels)}\n\n${chatter[Math.floor(Math.random()*chatter.length)]}`);
      const spins = [
        3 + Math.floor(Math.random() * 2),
        5 + Math.floor(Math.random() * 2),
        7 + Math.floor(Math.random() * 2),
      ];
      const final = [randomEmoji(), randomEmoji(), randomEmoji()];
      const maxSpin = Math.max(...spins);
      for (let i = 0; i < maxSpin; i++) {
        if (i < spins[0]) reels[0] = i === spins[0]-1 ? final[0] : randomEmoji();
        if (i < spins[1]) reels[1] = i === spins[1]-1 ? final[1] : randomEmoji();
        if (i < spins[2]) reels[2] = i === spins[2]-1 ? final[2] : randomEmoji();
        await sent.edit(`${render(...reels)}\n\n${chatter[Math.floor(Math.random()*chatter.length)]}`);
        await new Promise(r => setTimeout(r, 120 + (i * 40)));
      }
      const isJackpot = final.every(v => v === final[0]);
      const counts = {};
      final.forEach(v => counts[v] = (counts[v]||0)+1);
      const isPair = Object.values(counts).includes(2);
      const resultText = isJackpot ? "JACKPOT !!!\nเศรษฐีใหม่ถือกำเนิด 💰"
        : isPair ? ["อีกนิดเดียวเอง~","โถ่ จะได้อยู่แล้วเชียว","เกือบๆๆๆๆ","แทบจะถึงแล้ว !"][Math.floor(Math.random()*4)]
        : "**LOSE !**\n" + ["ลองใหม่นะ !","อีกครั้งมั้ยคะ ~","โถ่ สู้ๆน้า","เกลือจัด...","ตู้กินเรียบ","วันนี้ดวงไม่มา"][Math.floor(Math.random()*6)];
      await new Promise(r => setTimeout(r, 800));
      await sent.edit(`${render(...final)}\n\n${resultText}`);
      return;
    }

    // TTS join
    if (/^join$/i.test(body)) {
      const member = msg.guild?.members.cache.get(msg.author.id);
      const voiceChannel = member?.voice?.channel;
      if (!voiceChannel) {
        await msg.reply("เข้า VC ก่อนนะ แล้วค่อย @ฉัน join 🎤");
        return;
      }
      if (ttsSessions.has(msg.guild.id)) {
        await msg.reply("กำลังทำงานอยู่ใน VC แล้วนะ 🔊");
        return;
      }
      try {
        const connection = joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId: msg.guild.id,
          adapterCreator: msg.guild.voiceAdapterCreator,
          selfDeaf: false,
        });
        await entersState(connection, VoiceConnectionStatus.Ready, 10_000);
        const player = createAudioPlayer();
        connection.subscribe(player);
        ttsSessions.set(msg.guild.id, {
          connection, player,
          textChannelId: msg.channelId,
          voiceChannelId: voiceChannel.id,
          queue: [], speaking: false,
        });
        await msg.channel.send("# Xevra ได้เข้าร่วมการสนทนานี้แล้ว");
      } catch (err) {
        console.error("❌ TTS join error:", err);
        await msg.reply("เข้า VC ไม่ได้ 😅");
      }
      return;
    }

    // TTS voice: "@บอท voice" → แสดงรายการ, "@บอท voice th th-wavenet-b" → เปลี่ยน
    if (/^voice/i.test(body)) {
      const parts = body.split(/\s+/);
      if (parts.length === 1) {
        // แสดงรายการเสียงทั้งหมด
        const voices = listVoices();
        const lines = Object.entries(voices).map(([key, v]) =>
          `\`${key}\` — ${v.languageCode} ${v.ssmlGender === "FEMALE" ? "♀" : "♂"} (${v.name})`
        );
        await msg.reply(
          `**เสียงที่มี:**\n${lines.join("\n")}\n\n` +
          `ใช้ \`@บอท voice th <key>\` หรือ \`@บอท voice en <key>\` เพื่อเปลี่ยน`
        );
      } else if (parts.length === 3) {
        const [, lang, key] = parts;
        const ok = setVoice(msg.guild.id, lang, key);
        if (ok) await msg.reply(`✅ เปลี่ยนเสียง **${lang}** เป็น \`${key}\` แล้ว`);
        else await msg.reply(`❌ ไม่รู้จัก key นั้น ลอง \`@บอท voice\` เพื่อดูรายการ`);
      } else {
        await msg.reply(`ใช้ \`@บอท voice\` เพื่อดูรายการ หรือ \`@บอท voice th th-wavenet-b\` เพื่อเปลี่ยน`);
      }
      return;
    }

    // TTS leave
    if (/^(leave|หยุด)$/i.test(body)) {
      const s = ttsSessions.get(msg.guild?.id);
      if (!s) { await msg.reply("ไม่ได้อยู่ใน VC นะ 🤔"); return; }
      s.player.stop();
      s.connection.destroy();
      ttsSessions.delete(msg.guild.id);
      await msg.channel.send("# Xevra ได้ออกจากห้องสนทนานี้แล้ว");
      return;
    }

    const commandResult = parseAndExecute(msg.content);
    if (commandResult) {
      await msg.channel.sendTyping();
      await new Promise((r) => setTimeout(r, 1000));
      await msg.reply(commandResult);
    } else {
      await replyAsXevra(msg, body, null, null, msg.id, getImageAttachments(msg));
    }
    return;
  }

  try {
    await msg.channel.sendTyping();
    const originalMsg = referencedMessage || await msg.channel.messages.fetch(msg.reference.messageId);
    const originalText = originalMsg.content.trim();

    if (!originalText) {
      await msg.reply("ข้อความว่างเลยนะ แปลไม่ได้ 🤔");
      return;
    }

    const { result, direction } = detectAndConvert(originalText);

    if (direction === "none") {
      await msg.reply("แปลงไม่ได้เลยอ่ะ ข้อความไม่มี keyboard mapping ที่รู้จัก 🤷");
      return;
    }

    await originalMsg.reply(`\`\`\`\n: ${result}\n\`\`\``);

    // อ่านผลที่แปลงออกเสียงถ้า TTS session active อยู่
    const ttsSession = ttsSessions.get(msg.guild?.id);
    if (ttsSession) queueTTS(ttsSession, result, msg.guild.id);
  } catch (err) {
    console.error("❌ Error:", err);
    await msg.reply("เกิดข้อผิดพลาดบางอย่าง ลองใหม่นะ 😅");
  }
});

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "chat") return;

  if (!interaction.inGuild()) {
    await interaction.reply({
      content: "คำสั่งนี้ใช้ได้เฉพาะในเซิร์ฟเวอร์นะคะ",
      ephemeral: true,
    });
    return;
  }

  const canManageChat = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)
    || interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
  if (!canManageChat) {
    await interaction.reply({
      content: "คำสั่งนี้ให้ผู้ดูแลเซิร์ฟเวอร์ใช้เท่านั้นค่ะ",
      ephemeral: true,
    });
    return;
  }

  const enabled = interaction.options.getSubcommand() === "on";
  setXevraChatEnabled(interaction.guildId, enabled);
  await interaction.reply(enabled
    ? "เปิดระบบโต้ตอบของเซฟร่าแล้วค่ะ~"
    : "ปิดระบบโต้ตอบของเซฟร่าแล้วค่ะ");
});

// 👁️‍🗨️ react to translate
const EYE_EMOJI = ["👁️‍🗨️", "👁‍🗨"];
client.on("messageReactionAdd", async (reaction, user) => {
  if (user.bot) return;
  if (!EYE_EMOJI.includes(reaction.emoji.name)) return;

  try {
    if (reaction.partial) await reaction.fetch();
    if (reaction.message.partial) await reaction.message.fetch();

    const originalText = reaction.message.content?.trim();
    if (!originalText) return;

    await reaction.message.channel.sendTyping();
    const { result, direction } = detectAndConvert(originalText);
    if (direction === "none") return;

    await reaction.message.reply(`\`\`\`\n: ${result}\n\`\`\``);

    // อ่านผลที่แปลงออกเสียงถ้า TTS session active อยู่
    const ttsSession = ttsSessions.get(reaction.message.guild?.id);
    if (ttsSession) queueTTS(ttsSession, result, reaction.message.guild.id);
  } catch (err) {
    console.error("❌ Reaction translate error:", err);
  }
});

console.log("Node version:", process.version)
console.log("Discord.js version:", require("discord.js").version)

// Web server
const http = require("http");
const fs = require("fs");
const path = require("path");

const communityAuth = createCommunityAuth();
http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
  catch { res.writeHead(400); res.end(); return; }
  if (communityAuth.shouldHandle(req, pathname)) {
    communityAuth.handle(req, res, pathname).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    return;
  }
  if (req.method === "POST" && req.url === "/api/convert") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      try {
        const { text } = JSON.parse(body);
        const { result, direction } = detectAndConvert(text || "");
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ result, direction }));
      } catch {
        res.writeHead(400);
        res.end();
      }
    });
  } else if (req.method === "GET" && req.url === "/api/bot-info") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      avatar: client.user?.displayAvatarURL({ size: 128, extension: "png" }) ?? null,
      name: client.user?.username ?? "Xevra.GPT",
    }));
  } else if (req.method === "GET" && req.url === "/manifest.json") {
    const file = path.join(__dirname, "public", "manifest.json");
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": "application/manifest+json" });
      res.end(data);
    });
  } else if (req.method === "GET" && req.url.startsWith("/assets/")) {
    const assetPath = decodeURIComponent(req.url.replace(/\?.*$/, "")); // strip query string + decode spaces
    const file = path.join(__dirname, "public", assetPath);
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(file).toLowerCase();
      const mime = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" }[ext] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": mime, "Cache-Control": "public, max-age=86400" });
      res.end(data);
    });
  } else if (req.method === "GET" && /\.(js|css)$/.test(req.url)) {
    const filePath = path.join(__dirname, "public", decodeURIComponent(req.url.replace(/\?.*$/, "")));
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      const mime = req.url.endsWith(".css") ? "text/css" : "application/javascript";
      res.writeHead(200, { "Content-Type": mime });
      res.end(data);
    });
  } else {
    const routePath = req.url.split("?")[0];
    const page = routePath === "/about" ? "about.html"
               : routePath === "/how-to-use" ? "how-to-use.html"
               : "index.html";
    const file = path.join(__dirname, "public", page);
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(data);
    });
  }
}).listen(process.env.PORT || 3000, () => {
  console.log(`\n🚀 Starting bot login...\n`);
  console.log(`📍 Web server running on port ${process.env.PORT || 3000}\n`);
});

// Attempt login with comprehensive error handling
console.log("⏳ Logging in to Discord...");
const https = require("https");
https.get("https://discord.com/api/v10/gateway", (res) => {
  console.log("🌐 Discord API reachable, status:", res.statusCode);
}).on("error", (e) => {
  console.error("🌐 Discord API unreachable:", e.message);
});
client.login(process.env.BOT_TOKEN.trim())
  .then(() => {
    console.log("✅ Login successful!");
  })
  .catch((err) => {
    console.error("❌ Login failed! Error:", err.message);
    setTimeout(() => process.exit(1), 1000);
  });

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n⛔ Bot shutting down...");
  client.destroy();
  process.exit(0);
});
