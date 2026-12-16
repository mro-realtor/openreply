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
