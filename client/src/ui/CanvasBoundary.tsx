import { Component, type ReactNode } from 'react';

/**
 * Filet de sécurité autour du couloir Phaser. Si son code n'arrive pas (réseau coupé pendant le chargement à la demande)
 * ou s'il plante à l'affichage, seul le décor est remplacé par un message : la question et les votes restent utilisables.
 * Sans lui, React démonte toute l'application et la page devient vide.
 */
export default class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex aspect-[2/1] w-full items-center justify-center bg-[#0c0a10] p-4 text-center text-parchment/80">
        Le décor n’a pas pu s’afficher. La partie continue ; rechargez la page pour le retrouver.
      </div>
    );
  }
}
