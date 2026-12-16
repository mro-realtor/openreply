export const defaults = {
  confirmEn: "Thanks! A member of our team will be in touch.",
  confirmEs:
    "¡Gracias! Alguien de nuestro equipo se pondrá en contacto contigo.",
  askEn: "Could you send your US phone number again, including the area code?",
  askEs:
    "¿Puedes volver a enviarnos tu número de EE. UU. con el código de área?",
};

export const linkMessages = {
  en: "Here's your link!",
  es: "¡Aquí tienes tu enlace!",
};

export function isCaptureLink(value: string) {
  return /^https?:\/\//i.test(value) && URL.canParse(value);
}

export const captureLabels = { en: "Get the link", es: "Obtener el link" };

export const defaultFollowPrompt = "quick favor before i send your link. i don't make any money from this, it's free. if you want to support me, just don't unfollow after, and star the repo on github if it helps you. tap the button once you're following and i'll send it over";
