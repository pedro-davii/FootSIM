// O mesmo cálculo pode rodar direto nos testes ou em etapas na interface.
export type SimulationTask<T> = Generator<void,T,void>;

export function finishTask<T>(task:SimulationTask<T>):T {
  let step=task.next();
  while(!step.done)step=task.next();
  return step.value;
}

export async function runResponsive<T>(
  task:SimulationTask<T>,
  cancelled:()=>boolean,
  budgetMs=6
):Promise<T|null>{
  while(!cancelled()){
    const start=performance.now();
    do {
      const step=task.next();
      if(step.done)return step.value;
    } while(performance.now()-start<budgetMs);
    // Devolve o controle para eventos de toque, animações e pausa.
    await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  return null;
}
