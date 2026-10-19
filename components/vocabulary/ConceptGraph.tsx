"use client";

import { motion } from "motion/react";

export type GraphNode = {
  id: string;
  form: string;
  label: string;
  /** What links it to the centre, such as "Synonym" or "Shares 学". */
  relation: string;
  /** Typed relationships are stored; character links are derived. */
  kind: "typed" | "character";
  /** False for a placeholder that is not in the vocabulary yet. */
  selectable: boolean;
};

type ConceptGraphProps = {
  center: { form: string; label: string };
  nodes: readonly GraphNode[];
  onSelect: (id: string) => void;
};

const W = 360;
const H = 300;
const CX = W / 2;
const CY = H / 2;
const RING_X = 128;
const RING_Y = 104;
const CENTER_R = 40;
const NODE_R = 25;
// Past this, nodes overlap on one ring; the rest are listed below the graph.
const MAX_NODES = 12;

function nodeFontSize(text: string, radius: number): number {
  const length = [...text].length;
  if (length <= 2) return radius * 0.62;
  if (length === 3) return radius * 0.5;
  return radius * 0.4;
}

/**
 * The selected concept as a large centre node with every linked concept on a
 * ring around it. Solid edges are stored relationships; dashed edges are
 * shared-character links worked out on the fly. Each node is a button.
 */
export function ConceptGraph({ center, nodes, onSelect }: ConceptGraphProps) {
  const shown = nodes.slice(0, MAX_NODES);

  // Start at the top and go clockwise, so the first (strongest) link sits at 12 o'clock.
  const placed = shown.map((node, index) => {
    const angle = -Math.PI / 2 + (index / Math.max(shown.length, 1)) * Math.PI * 2;
    return { node, x: CX + Math.cos(angle) * RING_X, y: CY + Math.sin(angle) * RING_Y };
  });

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="group"
      aria-label={`${center.label} and ${nodes.length} linked ${nodes.length === 1 ? "word" : "words"}`}
    >
      {placed.map(({ node, x, y }, index) => (
        <motion.line
          key={`edge-${node.id}`}
          x1={CX}
          y1={CY}
          x2={x}
          y2={y}
          stroke={node.kind === "typed" ? "var(--color-accent-lavender-strong)" : "var(--color-accent-pink-strong)"}
          strokeWidth={node.kind === "typed" ? 2 : 1.5}
          strokeDasharray={node.kind === "typed" ? undefined : "4 4"}
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.35, delay: index * 0.03 }}
        />
      ))}

      <g aria-hidden="true">
        <circle cx={CX} cy={CY} r={CENTER_R} fill="var(--color-action)" />
        <text
          x={CX}
          y={CY}
          lang="zh-Hans"
          textAnchor="middle"
          dominantBaseline="central"
          fill="var(--color-on-action)"
          fontSize={nodeFontSize(center.form, CENTER_R)}
          fontWeight={500}
        >
          {center.form}
        </text>
      </g>

      {placed.map(({ node, x, y }, index) => {
        const fill = node.kind === "typed" ? "var(--color-accent-lavender-soft)" : "var(--color-accent-pink-soft)";
        const stroke = node.kind === "typed" ? "var(--color-accent-lavender-strong)" : "var(--color-accent-pink-strong)";
        const name = `${node.form}, ${node.label}. ${node.relation}${node.selectable ? "" : ". Not in your vocabulary yet"}`;
        const below = y >= CY;

        return (
          <motion.g
            key={node.id}
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: node.selectable ? 1 : 0.55, scale: 1 }}
            transition={{ duration: 0.25, delay: 0.1 + index * 0.03 }}
            style={{ transformOrigin: `${x}px ${y}px` }}
            role={node.selectable ? "button" : "img"}
            tabIndex={node.selectable ? 0 : -1}
            aria-label={name}
            className={node.selectable ? "graph-node cursor-pointer" : undefined}
            onClick={node.selectable ? () => onSelect(node.id) : undefined}
            onKeyDown={
              node.selectable
                ? (event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(node.id);
                    }
                  }
                : undefined
            }
          >
            <title>{name}</title>
            <circle cx={x} cy={y} r={NODE_R} fill={fill} stroke={stroke} strokeWidth={1.5} />
            <text
              x={x}
              y={y}
              lang="zh-Hans"
              textAnchor="middle"
              dominantBaseline="central"
              fill="var(--color-ink)"
              fontSize={nodeFontSize(node.form, NODE_R)}
              fontWeight={500}
            >
              {node.form}
            </text>
            <text
              x={x}
              y={below ? y + NODE_R + 12 : y - NODE_R - 7}
              textAnchor="middle"
              fill="var(--color-ink-muted)"
              fontSize={10}
            >
              {node.relation}
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}
