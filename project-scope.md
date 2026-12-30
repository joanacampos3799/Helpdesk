# AI-Powered Ticket Management System

## Problem

We receive hundreds of support emails daily. Our Agents manually read, classify and respond to each ticket -which is slow and leads to impersonal, canned responses.

## Solution

Build a ticket management system that uses AI to automatically classify, respond to and route support tickets - delivering faster, more personalized responses to students while freeing up agents for complex issues.

## Features

- Receive support emails and create tickets
- Auto-generate human-friendly responses using a knowledge base
- Ticket list with filtering and sorting
- Ticket detail view
- AI-powered ticket classification
- AI summaries
- AI-suggested replies
- User management (admin only)
- Dashboard to view and manage all tickets

## Ticket Statuses

Each ticket has exactly one status:

- **New**: received by email, waiting for the AI to try to answer it from the knowledge base (not shown in the ticket list)
- **Processing**: the AI is trying to answer it (not shown in the ticket list); it then becomes Resolved, or Open if the AI can't answer it
- **Open**: the ticket has been received and needs work
- **Resolved**: a solution or answer has been provided
- **Closed**: the ticket is finished and needs no further action

## Ticket Categories

Each ticket belongs to exactly one category:

- **General Question**
- **Technical Question**
- **Refund Request**

## Users and Roles

- **Admin**: the system is deployed with one admin account. The admin can create additional agent accounts.
- **Agent**: created by the admin; works on tickets.
