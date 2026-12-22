// Trains off the main thread so the page stays smooth, and reports its progress as it goes.
import { Solver, train } from './engine.js';

onmessage = ({ data }) => {
  const solver = new Solver();
  for (const report of train(solver, data.rounds)) {
    postMessage({ ...report, sum: report.done ? solver.sum : null });
  }
};
