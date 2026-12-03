import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  subtitulo?: string;
  acciones?: ReactNode;
};

export default function TituloPagina({ children, subtitulo, acciones }: Props) {
  return (
    <div className="mb-6 flex flex-col gap-3 text-left md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-tinta md:text-4xl">
          {children}
        </h1>
        {subtitulo && <p className="mt-1 text-base text-tenue">{subtitulo}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}
