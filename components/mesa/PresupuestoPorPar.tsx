import LecturaConstructor from "@/components/lectura/LecturaConstructor";
import { hrefConstructor, hrefPresupuesto } from "@/lib/staff-links";
import type { PresupuestoCaso } from "@/lib/lectura-constructor/caso-server";
import { MesaEnlace } from "./MesaBoton";
import { Marca } from "./piezas";

/** CASO_PRESUPUESTO=on: per pair of the caso, its live quote or the reading that mounts it. */
export default function PresupuestoPorPar({
  casoId,
  datos,
  quotes,
  builderBase,
}: {
  casoId: string;
  datos: PresupuestoCaso;
  quotes: { id: string; quoteNumber: string }[];
  builderBase: URLSearchParams | null;
}) {
  return (
    <div className="mt-4 grid gap-4">
      {datos.secciones.map(({ par, vivoId, view }) => {
        const q = new URLSearchParams(builderBase ?? undefined);
        if (par.sourceLang) q.set("sourceLang", par.sourceLang);
        if (par.targetLang) q.set("targetLang", par.targetLang);
        const titulo = par.targetLang ? `${(par.sourceLang || "?").toUpperCase()} → ${par.targetLang.toUpperCase()}` : "Idioma de destino aún sin saber";
        if (vivoId) {
          const n = quotes.find((x) => x.id === vivoId)?.quoteNumber ?? "";
          return (
            <div key={par.par} className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[#D5DAE1] px-3.5 py-2.5 text-[15px]">
              <b className="text-[#1A2E4A]">{titulo}</b>
              <Marca tono="ok">presupuesto {n}</Marca>
              <span className="flex-1 text-[#52606D]">Se edita y se pide precio a lavori en su página.</span>
              <MesaEnlace label="Abrir el presupuesto" href={hrefPresupuesto(vivoId)} variante="sec" que="el presupuesto" />
            </div>
          );
        }
        return (
          <section key={par.par} className="rounded-[14px] border border-[#D5DAE1] p-3.5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-[#1A2E4A]">{titulo}</h3>
              <Marca tono="info">sin presupuesto</Marca>
              <span className="flex-1" />
              <MesaEnlace label="Abrir en el constructor" href={hrefConstructor(q)} variante="sec" que="el constructor" />
            </div>
            <LecturaConstructor
              source={{ kind: "caso", casoId }}
              initialView={view}
              customer={datos.customer}
              expedienteRef={null}
              embedded
              fixedPair={par.targetLang ? { sourceLang: par.sourceLang, targetLang: par.targetLang } : undefined}
            />
          </section>
        );
      })}
    </div>
  );
}
