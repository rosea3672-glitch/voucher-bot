export default {
  async fetch(request) {
    const BOT_TOKEN = "9068791921:AAEip3sOd37_r57knlUz7PrD7iIvV5_XWSc";
    const TARGET_GROUP_ID = -1004459568768;
    const BACKUP_CHAT_ID = ""; // အရန် Group ID ရှိရင် ထည့်ထားပါ
    const SHOW_GROUP_NAME = false; // Group နာမည် ဖျောက်ထားမယ်
    const SHOW_SENDER_NAME = false; // ပို့သူနာမည် ဖျောက်ထားမယ်
    const NUMBERS_ONLY_TEXT = true; // ဂဏန်းပါတဲ့ စာသားတွေပဲ ပို့မယ်
    const ALLOW_DEPOSIT_SS = true; // ငွေသွင်း SS ပုံတွေကို ချွင်းချက်ထားပြီး ပို့မယ်

    if (request.method !== "POST") {
      return new Response("Voucher Bot is Active!", { status: 200 });
    }

    const escapeHtml = (str = "") =>
      String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    // ဂဏန်း (0-9 သို့မဟုတ် ၀-၉) ပါမပါ စစ်မယ် (@username နဲ့ Link ထဲကဂဏန်းကို ဖယ်ပြီးစစ်မယ်)
    const isVoucherText = (text = "") => {
      const cleaned = String(text)
        .replace(/https?:\/\/\S+/gi, "")
        .replace(/@[a-zA-Z0-9_]+/g, "");
      return /[0-9၀-၉]/.test(cleaned);
    };

    // ငွေသွင်း SS (ပုံ သို့မဟုတ် ပုံ/PDF ဖိုင်) ဟုတ်မဟုတ် စစ်မယ်
    const isDepositScreenshot = (msg) => {
      const isImageOrPdfDoc = Boolean(
        msg.document &&
          msg.document.mime_type &&
          (msg.document.mime_type.startsWith("image/") ||
            msg.document.mime_type === "application/pdf")
      );
      return Boolean(msg.photo || isImageOrPdfDoc);
    };

    const callTelegram = async (method, payload) => {
      const url = `https://api.telegram.org/bot${BOT_TOKEN}/${method}`;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });

          if (res.ok) return { ok: true };

          if (res.status === 429) {
            const data = await res.json().catch(() => ({}));
            const waitSec = (data.parameters && data.parameters.retry_after) || 3;
            if (waitSec > 10 || attempt === 3) {
              return { ok: false, retryable: true, status: 429 };
            }
            await sleep(waitSec * 1000);
            continue;
          }

          if (res.status >= 500) {
            if (attempt === 3) return { ok: false, retryable: true, status: res.status };
            await sleep(1500);
            continue;
          }

          return { ok: false, retryable: false, status: res.status };
        } catch (e) {
          if (attempt === 3) return { ok: false, retryable: true, status: 0 };
          await sleep(1500);
        }
      }
      return { ok: false, retryable: true, status: 0 };
    };

    const splitText = (text, maxLen = 3500) => {
      const chunks = [];
      let remaining = text;
      while (remaining.length > maxLen) {
        let idx = remaining.lastIndexOf("\n", maxLen);
        if (idx <= 0) idx = maxLen;
        chunks.push(remaining.slice(0, idx));
        remaining = remaining.slice(idx).replace(/^\n/, "");
      }
      if (remaining) chunks.push(remaining);
      return chunks;
    };

    const deliverMessage = async (destId, msg, chatId, header) => {
      // (က) ဘောင်ချာ စာသားသီးသန့်
      if (msg.text) {
        const chunks = splitText(msg.text, 3500);
        for (let i = 0; i < chunks.length; i++) {
          const prefix = i === 0 ? header : "";
          const res = await callTelegram("sendMessage", {
            chat_id: destId,
            text: `${prefix}${escapeHtml(chunks[i])}`,
            parse_mode: "HTML"
          });
          if (!res.ok) return res;
        }
        return { ok: true };
      }

      // (ခ) ငွေသွင်း SS ပုံ / ဖိုင်
      if (isDepositScreenshot(msg)) {
        if (!header) {
          const res = await callTelegram("copyMessage", {
            chat_id: destId,
            from_chat_id: chatId,
            message_id: msg.message_id
          });
          if (res.ok || res.retryable) return res;
          await callTelegram("sendMessage", {
            chat_id: destId,
            text: "⚠️ <i>ငွေသွင်း SS ပုံကို တိုက်ရိုက်ကူးမရပါ (မူရင်း Group ထဲတွင် ဝင်စစ်ပေးပါ)</i>",
            parse_mode: "HTML"
          });
          return { ok: true };
        }

        const originalCaption = msg.caption ? escapeHtml(msg.caption) : "";
        const fullCaption = `${header}${originalCaption}`;

        if (fullCaption.length <= 1000) {
          const res = await callTelegram("copyMessage", {
            chat_id: destId,
            from_chat_id: chatId,
            message_id: msg.message_id,
            caption: fullCaption,
            parse_mode: "HTML"
          });
          if (res.ok || res.retryable) return res;
        }

        const mediaRes = await callTelegram("copyMessage", {
          chat_id: destId,
          from_chat_id: chatId,
          message_id: msg.message_id,
          caption: header.slice(0, 1000),
          parse_mode: "HTML"
        });

        if (!mediaRes.ok) {
          if (mediaRes.retryable) return mediaRes;
          await callTelegram("sendMessage", {
            chat_id: destId,
            text: `${header}⚠️ <i>ငွေသွင်း SS ပုံကို တိုက်ရိုက်ကူးမရပါ (မူရင်း Group ထဲတွင် ဝင်စစ်ပေးပါ)</i>`,
            parse_mode: "HTML"
          });
        }

        if (msg.caption) {
          const chunks = splitText(msg.caption, 3500);
          for (const chunk of chunks) {
            const textRes = await callTelegram("sendMessage", {
              chat_id: destId,
              text: `${header}${escapeHtml(chunk)}`,
              parse_mode: "HTML"
            });
            if (!textRes.ok) return textRes;
          }
        }
        return { ok: true };
      }

      return { ok: true };
    };

    try {
      const update = await request.json();
      const msg = update.message || update.channel_post;

      if (!msg || !msg.chat) {
        return new Response("OK", { status: 200 });
      }

      const chatId = msg.chat.id;
      const backupId = BACKUP_CHAT_ID ? Number(BACKUP_CHAT_ID) : null;

      // Target Group / Backup Group / Private Chat ဆို ကျော်မယ်
      if (
        chatId === TARGET_GROUP_ID ||
        (backupId && chatId === backupId) ||
        msg.chat.type === "private"
      ) {
        return new Response("OK", { status: 200 });
      }

      // ဘောင်ချာစာသား ဟုတ်မဟုတ် နဲ့ ငွေသွင်း SS ဟုတ်မဟုတ် စစ်ထုတ်မယ်
      const allowText = Boolean(msg.text && (!NUMBERS_ONLY_TEXT || isVoucherText(msg.text)));
      const allowMedia = Boolean(ALLOW_DEPOSIT_SS && isDepositScreenshot(msg));

      if (!allowText && !allowMedia) {
        return new Response("OK", { status: 200 });
      }

      const groupName = escapeHtml(msg.chat.title || "Unknown Group");
      const senderName = msg.from
        ? escapeHtml([msg.from.first_name, msg.from.last_name].filter(Boolean).join(" "))
        : "Admin";

      const headerLines = [];
      if (SHOW_GROUP_NAME) headerLines.push(`📌 <b>${groupName}</b>`);
      if (SHOW_SENDER_NAME) headerLines.push(`👤 <i>${senderName}</i>`);
      const header =
        headerLines.length > 0 ? `${headerLines.join("\n")}\n━━━━━━━━━━━━━━\n` : "";

      const mainRes = await deliverMessage(TARGET_GROUP_ID, msg, chatId, header);

      if (mainRes.ok) {
        return new Response("OK", { status: 200 });
      }

      if (mainRes.retryable && backupId) {
        const backupHeader = header
          ? `⚠️ <b>[အရန်လမ်းကြောင်း]</b>\n${header}`
          : `⚠️ <b>[အရန်လမ်းကြောင်း]</b>\n`;
        const backupRes = await deliverMessage(backupId, msg, chatId, backupHeader);
        if (backupRes.ok) {
          return new Response("OK", { status: 200 });
        }
      }

      if (mainRes.retryable) {
        return new Response("Retry later", { status: 500 });
      }

      return new Response("OK", { status: 200 });
    } catch (err) {
      return new Response("Retry later", { status: 500 });
    }
  }
};
