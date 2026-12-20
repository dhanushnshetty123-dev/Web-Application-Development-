/**
 * Central command simulator registry.
 * To add a new command simulator, add it to the appropriate module
 * (fs.js, perms.js, text.js, system.js, network.js) or register it here.
 */

import { fsCommands } from './fs.js';
import { permsCommands } from './perms.js';
import { textCommands } from './text.js';
import { systemCommands } from './system.js';
import { networkCommands } from './network.js';

export const commandRegistry = {
  ...fsCommands,
  ...permsCommands,
  ...textCommands,
  ...systemCommands,
  ...networkCommands,
};

export function registerCommand(name, handler) {
  commandRegistry[name] = handler;
}
