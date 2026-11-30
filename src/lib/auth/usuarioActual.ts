import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { RolUsuario } from "@/types/database";

export interface UsuarioActual {
  id: string;
  nombre: string;
  rol: RolUsuario;
  aseguradora_id: string | null;
}

// Usuario de Supabase Auth de la sesión actual. Cada llamada a getUser() es un
// pedido de red al servicio de autenticación: con `cache` de React, el layout
// y la página comparten un único pedido en vez de repetirlo (antes eran tres
// por cada carga de pantalla). El caché vale solo durante un mismo render.
export const getAuthUser = cache(async () => {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  return user;
});

// Devuelve el usuario de negocio (tabla `usuarios`) vinculado a la sesión
// autenticada actual, con su rol y aseguradora, o null si no hay sesión o
// si la cuenta todavía no fue vinculada (ver /catalogos/usuarios).
export const getUsuarioActual = cache(async (): Promise<UsuarioActual | null> => {
  const user = await getAuthUser();
  if (!user) return null;

  const supabase = createClient();
  const { data } = await supabase
    .from("usuarios")
    .select("id, nombre, rol, aseguradora_id")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  return data as UsuarioActual | null;
});

export async function getUsuarioActualId(): Promise<string | null> {
  const usuario = await getUsuarioActual();
  return usuario?.id ?? null;
}
