"use client";

import { isGeminiKeyFormat } from "../lib/gemini-key-format";
import { createContext, useRef, useState, type RefObject } from "react";
import { setPersonalGeminiKey } from "../lib/client-media";

export const GeminiProfileContext = createContext<() => void>(() => {});

export function GeminiProfile({ dialog, personal, local, update }: {
  dialog: RefObject<HTMLDialogElement | null>; personal: boolean; local: boolean; update: (ready: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  return <dialog ref={dialog} className="gemini-profile-dialog" aria-labelledby="gemini-profile-title" onClose={() => {
    if (input.current) input.current.value = "";
    setError("");
  }}>
    <form onSubmit={event => {
      event.preventDefault();
      const key = input.current?.value.trim() ?? "";
      if (!isGeminiKeyFormat(key)) {
        setError("Pega la clave completa que generaste en Google AI Studio.");
        return;
      }
      setPersonalGeminiKey(key);
      update(true);
      dialog.current?.close();
    }}>
      <header className="gemini-profile-heading">
        <h2 id="gemini-profile-title">Perfil de Gemini</h2>
        <button type="button" className="quiet" aria-label="Cerrar perfil" onClick={() => dialog.current?.close()}>×</button>
      </header>
      <p>{personal ? "Tu clave está activa en esta pestaña." : local ? "Está activa la clave del arranque local." : "Usa tu propia clave para activar las funciones de Gemini."}</p>
      <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Obtener clave en Google AI Studio ↗</a>
      <label className="field">Clave de API de Gemini
        <input ref={input} type="password" autoComplete="off" spellCheck={false} autoCapitalize="off"
          maxLength={180} placeholder={personal ? "Pega otra clave para sustituirla" : "Pega tu clave aquí"} />
      </label>
      <small>Se mantiene en memoria hasta que recargues o cierres la pestaña. Las solicitudes de IA usan tu cuenta de Google.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" type="submit">{personal ? "Cambiar clave" : "Usar esta clave"}</button>
        {personal && <button type="button" onClick={() => {
          setPersonalGeminiKey("");
          update(false);
          dialog.current?.close();
        }}>Quitar clave</button>}
      </div>
    </form>
  </dialog>;
}
