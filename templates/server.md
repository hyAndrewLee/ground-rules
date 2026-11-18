# Server conventions

- Backend dependency direction: routes → services/business logic → db adapters. Routes own transport parsing, validation and authorization; services own domain rules; db modules own persistence. Keep client-facing contracts separate when needed, without importing server secrets or db code into client bundles.
